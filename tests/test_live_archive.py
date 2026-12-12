"""The growing website feed must never mutate or replace the classroom fixture."""

from dataclasses import replace

import pytest

from scut_insight.cleaner import parse_article_html
from scut_insight.collector import list_page_url
from web.archive import decode, duplicate, encode, list_news, restore


def test_history_pagination_deduplicates_links_and_skips_missing_tail():
    class Lists:
        def get(self, url, name):
            if url == list_page_url(2):
                return None
            return """
            <div class="post-news"><div class="news-item">
            <a href="/en/2025/0101/c640a59290/page.htm">History</a>
            </div></div>
            <ul class="pages"><li><a href="/en/Newsw/list3.htm">endpage</a></li></ul>"""

    items, missing = list_news(Lists())
    assert list(items) == ["c640a59290"] and missing == [2]


def test_live_restore_and_quote_integrity(tmp_path):
    target = tmp_path / "sample.db"
    db = restore(tmp_path, target)
    a = db.list_articles()[0]
    record = encode(a)
    assert decode(record).content_hash == a.content_hash
    record["passages"][0]["text"] += " modified"
    with pytest.raises(ValueError):
        decode(record)
    with pytest.raises(FileExistsError):
        restore(tmp_path, target)
    assert len(db.list_articles()) == 60


def test_official_duplicate_needs_strong_text_match():
    a = parse_article_html(
        "<html><body><h1>Final</h1><p>"
        + ("Campus report text with many words. " * 8)
        + "</p></body></html>",
        list_title="Report",
    )
    assert duplicate(a, [a]) == a.article_id
    b = replace(
        a,
        content_hash="changed",
        passages=[replace(a.passages[0], text=a.passages[0].text + " extra")],
    )
    assert duplicate(b, [a]) == a.article_id
    assert duplicate(replace(b, title="Unrelated"), [a]) is None
