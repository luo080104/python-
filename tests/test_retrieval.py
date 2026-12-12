"""Unit tests for Python BM25 & TF-IDF retrieval engine, recency, and edge statuses."""

from __future__ import annotations

from scut_insight.cleaner import parse_article_html
from scut_insight.retrieval import SearchEngine, parse_query


def _sample_articles():
    a1 = parse_article_html(
        """<html><head><title>SCUT Joins the UNU Global AI Network</title></head>
        <body><div class="news_meta">十二月 01, 2026</div>
        <div class="wp_articlecontent">
          <p>SCUT officially joined the United Nations University Global AI Network to promote artificial intelligence cooperation.</p>
        </div></body></html>""",
        source_url="https://www.scut.edu.cn/en/2026/1201/c640a1/page.htm",
    )
    a2 = parse_article_html(
        """<html><head><title>Collaborative Research Published in Science</title></head>
        <body><div class="news_meta">十二月 05, 2026</div>
        <div class="wp_articlecontent">
          <p>A research paper on atmospheric organic nitrogen in global oceans was published in Science by SCUT researchers.</p>
          <p>Marine aerosol samples were collected across the South China Sea to evaluate CO₂ and nitrogen fluxes.</p>
        </div></body></html>""",
        source_url="https://www.scut.edu.cn/en/2026/1205/c640a2/page.htm",
    )
    a3 = parse_article_html(
        """<html><head><title>Quantum Photonics Symposium Held</title></head>
        <body><div class="news_meta">十一月 10, 2026</div>
        <div class="wp_articlecontent">
          <p>Faculty and students discussed campus outreach programs and educational workshops.</p>
        </div></body></html>""",
        source_url="https://www.scut.edu.cn/en/2026/1110/c640a3/page.htm",
    )
    return [a1, a2, a3]


def test_parse_query_recency_and_chinese_expansion():
    p = parse_query("最近有哪些国际合作")
    assert p["recency"] is True
    assert "international" in p["added"]
    assert "cooperation" in p["added"]


def test_bm25_and_tfidf_search_return_evidence_and_preserve_co2():
    eng = SearchEngine(_sample_articles(), corpus_version="test-v1")

    res_bm25 = eng.search("marine nitrogen CO2", method="bm25")
    assert res_bm25["status"] == "ok"
    assert res_bm25["results"][0]["article_id"] == "c640a2"
    assert res_bm25["results"][0]["best"] == "c640a2-v1-p2" or res_bm25["results"][0]["best"] == "c640a2-v1-p1"
    assert len(res_bm25["results"][0]["evidence"]) == 2

    res_tfidf = eng.search("UNU Global AI Network", method="tfidf")
    assert res_tfidf["status"] == "ok"
    assert res_tfidf["results"][0]["article_id"] == "c640a1"


def test_blank_empty_and_no_reliable_evidence_statuses():
    eng = SearchEngine(_sample_articles(), corpus_version="test-v1")

    assert eng.search("   ")["status"] == "blank"
    assert eng.search("nonexistent_mars_colony_xyz")["status"] == "empty"

    # Title-only match with zero body passage evidence -> no_reliable_evidence
    res_title_only = eng.search("Quantum Photonics")
    assert res_title_only["status"] == "no_reliable_evidence"
    assert res_title_only["results"][0]["article_id"] == "c640a3"
    assert res_title_only["results"][0]["evidence"] == []


def test_unsupported_method_raises_s4():
    import pytest

    eng = SearchEngine(_sample_articles(), corpus_version="test-v1")
    with pytest.raises(ValueError, match="Unsupported retrieval method"):
        eng.search("marine nitrogen", method="dense")


def test_campus_arts_terms_are_explicit_without_matching_scientific_performance():
    parsed = parse_query("大学合唱团的艺术展演")
    assert {"choir", "choral", "showcase"}.issubset(parsed["added"])
    assert "performance" not in parsed["terms"]
    assert parsed["own"] == []
    assert "seminar" in parse_query("学生讲座")["added"]


def test_exact_query_keeps_only_the_matching_sentence_and_respects_filters():
    articles = _sample_articles()
    art = articles[1]
    art.passages[1].text = "Sample sites differed. Samples from the South China Sea were analysed."
    engine = SearchEngine(articles)
    for method in ("tfidf", "bm25"):
        hit = engine.search('“sOuTh  china SEA”', method=method)
        assert hit["parsed"]["added"] == []
        row, = hit["results"]
        assert row["excerpt"]["text"] == "Samples from the South China Sea were analysed."
        assert row["excerpt"]["start"] == 23
        assert not engine.search('"South China Sea"', method=method, month="2026-11")["results"]
        assert not engine.search('"South China Se"', method=method)["results"]
        assert not engine.search('"global nitrogen"', method=method)["results"]
        assert engine.search('"Quantum Photonics"', method=method)["results"][0]["best"] is None
        assert engine.search('"the"', method=method)["results"]
        assert engine.search('"  "', method=method)["status"] == "blank"
