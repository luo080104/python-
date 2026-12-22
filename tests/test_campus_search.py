"""Black-box tests on synthetic events. The JS runner reads the same fixtures."""

import json
from pathlib import Path

import pytest

from scut_insight.ask import answer_query
from scut_insight.cleaner import parse_article_html
from scut_insight.retrieval import SearchEngine
from scut_insight.semantic import hybrid_search
from web.search_assets import CORE, browser_rules, static_search

FIXTURES = Path(__file__).parent / "fixtures"
CASES = json.loads((FIXTURES / "campus-counts.json").read_text(encoding="utf-8"))


def news(i, item):
    text = "".join("<p>" + s + "</p>" for s in item["sentences"])
    return parse_article_html(
        f'<html><body><div class="wp_articlecontent">{text}</div></body></html>',
        source_url=f"https://www.scut.edu.cn/en/2026/0101/c640a{i}/page.htm",
        list_title=item["title"],
    )


def test_query_rule_export_is_current():
    assert (CORE / "campus-rules.mjs").read_text(encoding="utf-8") == browser_rules()
    bundled = static_search()
    assert "import {" not in bundled
    assert bundled.count("export function indexCorpus(") == 1


@pytest.mark.parametrize("method", ["bm25", "tfidf"])
@pytest.mark.parametrize("item", CASES, ids=lambda d: d["title"])
def test_unit_scope_and_counterexamples(item, method):
    engine = SearchEngine([news(1, item)])
    for q, supported, reason in item["cases"]:
        result = engine.search(q, method=method)
        row = result["results"][0]
        assert row.get("evidence_reason") == result.get("evidence_reason") == reason, q
        assert row["best"] in row["evidence"]
        quote = row["excerpt"]
        assert quote["text"] in item["sentences"]
        if supported:
            assert not result.get("evidence_notice"), q
            assert supported in quote["text"], q
        else:
            assert row["evidence_notice"] == "missing_action"
            answer = answer_query(engine, q=q, stub_cited=True, allow_external=False)
            assert answer["status"] == "insufficient_evidence"
            assert not answer["evidence"]


@pytest.mark.parametrize("method", ["bm25", "tfidf"])
def test_union_first_then_limit_and_exclusion_of_misleading_evidence(method):
    engine = SearchEngine([news(i+1, item) for i, item in enumerate(CASES)])
    q = "第四届文化节有多少位教师或毕业典礼有多少位家长"
    result = engine.search(q, method=method)
    assert [r["rank"] for r in result["results"]] == [1, 2]
    assert engine.search(q, method=method, top_k=1)["results"] == result["results"][:1]
    assert engine.search("第十一届文化节或毕业典礼", method=method, top_k=1)["results"][0]["matched_query"] == "毕业典礼"
    answer = answer_query(
        engine, q="毕业典礼有多少位家长或第四届文化节有多少位学生",
        allow_external=False, stub_cited=True,
    )
    assert len(answer["evidence"]) == 1
    assert "27 parents" in answer["evidence"][0]["excerpt"]["text"]


def test_optional_semantic_mode_cannot_restore_an_excluded_edition():
    engine = SearchEngine([news(1, CASES[1])])
    answer = hybrid_search(engine, None, "第十一届文化节")
    assert answer["fallback"] == "literal"
    assert answer["results"] == []
