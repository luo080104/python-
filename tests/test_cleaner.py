"""Unit tests for SCUT HTML cleaner, Chinese/English date parsing, and Trafilatura comparator."""

from __future__ import annotations

import pytest

from scut_insight.cleaner import (
    compare_extractors,
    normalize_for_search,
    parse_article_html,
    parse_date_string,
)

SAMPLE_SCUT_HTML = """<!doctype html>
<!-- saved from url=(0055)https://www.scut.edu.cn/en/2026/1201/c640a99999/page.htm -->
<html lang="en">
<head><meta charset="utf-8"><title>SCUT Team Develops CO₂ Capture Catalyst</title></head>
<body>
  <nav><a href="/en/">Home</a></nav>
  <div class="view-title">SCUT Team Develops CO₂ Capture Catalyst</div>
  <div class="news_meta">十二月 04, 2026</div>
  <div class="wp_articlecontent">
    <p>On December 1, a research team at SCUT reported a porous catalyst that captures CO₂ with high efficiency.</p>
    <p>The collaborative study with international partner universities was published in Science.</p>
    <p>381 Wushan Road, Tianhe District, Guangzhou, 510641</p>
  </div>
  <footer>© 2025 South China University of Technology. All Rights Reserved. 粤ICP备05084312号</footer>
</body>
</html>
"""


def test_parse_chinese_and_english_dates():
    assert parse_date_string("十二月 04, 2026") == "2026-12-04"
    assert parse_date_string("十一月 28, 2026") == "2026-11-28"
    assert parse_date_string("一月 5, 2026") == "2026-01-05"
    assert parse_date_string("2026年12月04日") == "2026-12-04"
    assert parse_date_string("December 4, 2026") == "2026-12-04"
    assert parse_date_string("2026-12-01") == "2026-12-01"
    # M3: Reject impossible Gregorian calendar dates
    assert parse_date_string("二月 31, 2026") is None
    assert parse_date_string("2026-02-30") is None
    assert parse_date_string("2025-02-29") is None
    assert parse_date_string("2024-02-29") == "2024-02-29"
    assert parse_date_string("No date here") is None


def test_parse_article_html_extracts_clean_passages_and_preserves_co2():
    art = parse_article_html(SAMPLE_SCUT_HTML)
    assert art.article_id == "c640a99999"
    assert art.title == "SCUT Team Develops CO₂ Capture Catalyst"
    assert art.publication_date == "2026-12-04"
    assert art.source_url == "https://www.scut.edu.cn/en/2026/1201/c640a99999/page.htm"
    assert len(art.passages) == 2
    assert "CO₂" in art.passages[0].text
    assert "co2" in normalize_for_search(art.passages[0].text)
    assert all("Wushan Road" not in p.text for p in art.passages)
    assert art.topic == "科研进展"
    assert len(art.keywords) >= 2


def test_mixed_div_and_p_preserves_lead_and_inline_spacing_s1_l1():
    html = """<html><head><title>Mixed DOM and Inline Tags</title></head>
    <body><div class="wp_articlecontent">
      <div>Recently, Wen Zhilin, a doctoral student at SCUT, completed the 33<sup>rd</sup> APEC milestone study.</div>
      <p>The findings were published in <i>Nature</i>, advancing clean energy science.</p>
    </div></body></html>"""
    art = parse_article_html(html)
    # S1: lead <div> is preserved in DOM order before <p>
    assert len(art.passages) == 2
    assert art.passages[0].text.startswith("Recently, Wen Zhilin")
    # L1: no stray spaces introduced around <sup> or <i>
    assert "33rd APEC" in art.passages[0].text
    assert "in Nature," in art.passages[1].text


def test_real_c640a60252_snapshot_retains_lead_paragraph_s1():
    from pathlib import Path

    snap = Path(__file__).resolve().parents[1] / "data/raw/articles/c640a60252.html"
    if not snap.exists():
        pytest.skip("Raw snapshot not present")
    art = parse_article_html(snap.read_text(encoding="utf-8"))
    assert len(art.passages) == 4
    assert art.passages[0].text.startswith("Recently, Wen Zhilin, a doctoral student")


def test_parse_article_html_missing_date_returns_none():
    html = """<html><head><title>Undated Campus Update</title></head>
    <body><div class="wp_articlecontent"><p>Students gathered at Wushan Campus for an open robotics showcase and seminar.</p></div></body></html>"""
    art = parse_article_html(html)
    assert art.publication_date is None
    assert art.date_source == "missing"
    assert art.source_url is None


def test_parse_article_html_rejects_empty_body():
    html = """<html><head><title>Photo Gallery</title></head>
    <body><div class="wp_articlecontent"><p><img src="a.jpg"></p></div></body></html>"""
    with pytest.raises(ValueError, match="正文为空"):
        parse_article_html(html)


def test_compare_extractors_detects_bs4_cleanliness():
    cmp = compare_extractors(SAMPLE_SCUT_HTML)
    assert cmp["bs4"]["paragraphs"] == 2
    assert cmp["bs4"]["footer_leak_lines"] == 0
